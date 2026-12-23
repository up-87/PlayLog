<script setup lang="ts">
import { computed } from 'vue'
import type { Needs, Tile } from './logic'

/**
 * One tile of the borough in pixel style, 10 × 10 units: the ground, then what stands on it by kind
 * and step. A zone still empty shows its colour as a dashed lot; one that lacks something to grow
 * shows a blinking sign for it.
 */
const props = defineProps<{ tile: Tile; x: number; y: number; index: number; needs?: Needs; grew?: boolean }>()

const GRASS = ['#7fbf5a', '#78b955', '#84c45f']
const ZONE = { home: '#3bb273', shop: '#2f9bff', works: '#f6ae2d' } as const
const ROOFS = ['#d6402f', '#b5523b', '#c9752f', '#8e3b46']
const variant = computed(() => (props.index * 2654435761) >>> 28)
const grass = computed(() => GRASS[props.index % 3]!)
const roof = computed(() => ROOFS[variant.value % 4]!)
const lack = computed(() => {
  const need = props.needs
  if (!need) return undefined
  if (!need.road) return 'road'
  if (!need.power) return 'power'
  if (!need.water && props.tile.level >= 1) return 'water'
  return undefined
})
</script>

<template>
  <g :transform="`translate(${x} ${y})`" :class="{ grew }">
    <!-- Ground. -->
    <rect v-if="tile.kind === 'water' || (tile.kind === 'road' && tile.level === 1)" width="10" height="10" fill="#3d8fd1" />
    <rect v-else width="10" height="10" :fill="tile.kind === 'road' ? '#5b5d63' : grass" />
    <template v-if="tile.kind === 'water'">
      <path :d="`M1 ${3 + (variant % 3)}h2M6 ${6 + (variant % 2)}h2`" stroke="#9fd0f5" stroke-width="0.6" />
    </template>
    <template v-else-if="tile.kind === 'grass'">
      <rect :x="1 + (variant % 7)" :y="2 + (variant % 5)" width="0.6" height="0.6" fill="#5f9e3f" />
      <rect :x="6 - (variant % 4)" :y="7 - (variant % 3)" width="0.6" height="0.6" fill="#9ad36f" />
    </template>
    <template v-else-if="tile.kind === 'trees'">
      <circle cx="3" cy="4" r="2.6" fill="#2f7a3a" /><circle cx="7" cy="3.5" r="2.3" fill="#3a8c44" /><circle cx="5.5" cy="7" r="2.6" fill="#2a6d33" />
      <circle cx="2.4" cy="3.3" r="0.8" fill="#4fa55a" /><circle cx="6.4" cy="2.8" r="0.7" fill="#56ad60" />
    </template>
    <template v-else-if="tile.kind === 'road'">
      <template v-if="tile.level === 1">
        <rect x="0" y="1.5" width="10" height="7" fill="#8a5a2b" />
        <path d="M2 1.5v7M4.5 1.5v7M7 1.5v7" stroke="#6b431d" stroke-width="0.4" />
        <rect x="0" y="1" width="10" height="0.6" fill="#4a2e12" /><rect x="0" y="8.4" width="10" height="0.6" fill="#4a2e12" />
      </template>
      <template v-else>
        <path d="M1 5h2M4 5h2M7 5h2" stroke="#e8e2c4" stroke-width="0.5" />
        <rect width="10" height="0.5" fill="#46474c" /><rect y="9.5" width="10" height="0.5" fill="#46474c" />
      </template>
    </template>
    <!-- Zones: a dashed lot, then what people built. -->
    <template v-else-if="tile.kind === 'home' || tile.kind === 'shop' || tile.kind === 'works'">
      <rect x="0.6" y="0.6" width="8.8" height="8.8" fill="none" :stroke="ZONE[tile.kind]" stroke-width="0.6" :stroke-dasharray="tile.level ? '0' : '1.2 0.8'" :opacity="tile.level ? 0.5 : 0.9" />
      <template v-if="tile.kind === 'home'">
        <template v-if="tile.level === 1">
          <rect x="2.5" y="4.5" width="5" height="4" fill="#f2e6c9" stroke="#3a2a12" stroke-width="0.3" />
          <path d="M1.8 4.8L5 2l3.2 2.8z" :fill="roof" stroke="#3a2a12" stroke-width="0.3" />
          <rect x="4.4" y="6.4" width="1.3" height="2.1" fill="#6b431d" /><rect x="3" y="5.3" width="1" height="1" fill="#8fd3ff" />
        </template>
        <template v-else-if="tile.level === 2">
          <rect x="0.8" y="5" width="4" height="3.8" fill="#f2e6c9" stroke="#3a2a12" stroke-width="0.3" /><path d="M0.4 5.2L2.8 3l2.4 2.2z" :fill="roof" stroke="#3a2a12" stroke-width="0.3" />
          <rect x="5.2" y="3.8" width="4" height="5" fill="#e9dcc0" stroke="#3a2a12" stroke-width="0.3" /><path d="M4.8 4L7.2 1.6l2.4 2.4z" fill="#8e3b46" stroke="#3a2a12" stroke-width="0.3" />
          <rect x="2" y="6" width="0.9" height="0.9" fill="#8fd3ff" /><rect x="6.4" y="5" width="0.9" height="0.9" fill="#8fd3ff" /><rect x="7.6" y="6.6" width="1" height="2.2" fill="#6b431d" />
        </template>
        <template v-else-if="tile.level === 3">
          <rect x="1.5" y="1" width="7" height="8" fill="#d9c7a3" stroke="#3a2a12" stroke-width="0.35" />
          <rect x="1.5" y="1" width="7" height="1" :fill="roof" />
          <rect v-for="k in 6" :key="k" :x="2.4 + ((k - 1) % 3) * 2" :y="2.8 + Math.floor((k - 1) / 3) * 2.2" width="1.2" height="1.2" fill="#8fd3ff" />
          <rect x="4.3" y="7.3" width="1.4" height="1.7" fill="#6b431d" />
        </template>
      </template>
      <template v-else-if="tile.kind === 'shop'">
        <template v-if="tile.level === 1">
          <rect x="2" y="4" width="6" height="4.8" fill="#f7f3e8" stroke="#1f3a5a" stroke-width="0.3" />
          <path d="M1.6 4h6.8v1.4H1.6z" fill="#2f9bff" /><path d="M2.4 4v1.4M4 4v1.4M5.6 4v1.4M7.2 4v1.4" stroke="#fff" stroke-width="0.5" />
          <rect x="3" y="6" width="2" height="1.6" fill="#8fd3ff" /><rect x="5.6" y="6" width="1.3" height="2.8" fill="#1f3a5a" />
        </template>
        <template v-else-if="tile.level === 2">
          <rect x="0.8" y="2.6" width="8.4" height="6.4" fill="#eef1f6" stroke="#1f3a5a" stroke-width="0.3" />
          <rect x="0.8" y="2.6" width="8.4" height="1.4" fill="#e5484d" /><rect x="1.6" y="4.8" width="3" height="2.4" fill="#8fd3ff" /><rect x="5.4" y="4.8" width="3" height="2.4" fill="#8fd3ff" />
          <rect x="4.2" y="7.4" width="1.6" height="1.6" fill="#1f3a5a" />
        </template>
        <template v-else-if="tile.level === 3">
          <rect x="1" y="0.6" width="8" height="8.6" fill="#a9c6e8" stroke="#1f3a5a" stroke-width="0.35" />
          <rect v-for="k in 8" :key="k" :x="1.8 + ((k - 1) % 4) * 1.7" :y="1.6 + Math.floor((k - 1) / 4) * 2" width="1" height="1.3" fill="#e9f6ff" />
          <rect x="1" y="5.8" width="8" height="1.2" fill="#2f9bff" /><rect x="3.8" y="7.2" width="2.4" height="2" fill="#1f3a5a" />
        </template>
      </template>
      <template v-else>
        <template v-if="tile.level === 1">
          <rect x="1.5" y="4.5" width="7" height="4.4" fill="#b8a27a" stroke="#3a2a12" stroke-width="0.3" /><path d="M1.5 4.5l2.3-1.5v1.5l2.3-1.5v1.5l2.4-1.5v1.5" fill="#8a7454" stroke="#3a2a12" stroke-width="0.3" />
          <rect x="4" y="6.6" width="2" height="2.3" fill="#5b4a33" />
        </template>
        <template v-else>
          <rect x="0.8" y="4" width="8.4" height="5" fill="#a08c69" stroke="#3a2a12" stroke-width="0.3" />
          <rect x="1.6" y="1" width="1.4" height="3" fill="#7a6a52" stroke="#3a2a12" stroke-width="0.25" />
          <rect v-if="tile.level === 3" x="6.4" y="0.6" width="1.4" height="3.4" fill="#7a6a52" stroke="#3a2a12" stroke-width="0.25" />
          <circle class="smoke" cx="2.3" cy="0.6" r="0.9" fill="#d8d8d8" opacity="0.8" />
          <circle v-if="tile.level === 3" class="smoke late" cx="7.1" cy="0.2" r="0.9" fill="#d8d8d8" opacity="0.8" />
          <rect x="2" y="5.4" width="1.4" height="1.2" fill="#ffd23f" /><rect x="4.4" y="5.4" width="1.4" height="1.2" fill="#ffd23f" /><rect x="6.8" y="5.4" width="1.4" height="1.2" fill="#ffd23f" />
          <rect x="4" y="7.2" width="2" height="1.8" fill="#5b4a33" />
        </template>
      </template>
    </template>
    <template v-else-if="tile.kind === 'park'">
      <path d="M0 6h10" stroke="#d9c79a" stroke-width="1.2" /><circle cx="3" cy="3.6" r="2.2" fill="#2f7a3a" /><rect x="2.7" y="5" width="0.6" height="1.4" fill="#6b431d" />
      <circle cx="7.5" cy="3" r="1.4" fill="#e94f37" /><circle cx="7.5" cy="3" r="0.5" fill="#ffd23f" /><rect x="6" y="7.4" width="3" height="0.6" fill="#6b431d" /><rect x="6.2" y="8" width="0.4" height="0.9" fill="#6b431d" /><rect x="8.4" y="8" width="0.4" height="0.9" fill="#6b431d" />
    </template>
    <template v-else-if="tile.kind === 'power'">
      <rect x="1" y="3.5" width="8" height="5.6" fill="#8c8f99" stroke="#2c2d33" stroke-width="0.35" /><rect x="6.2" y="0.6" width="1.6" height="3" fill="#6d7079" stroke="#2c2d33" stroke-width="0.3" />
      <path d="M5 4.2L3.3 6.8h1.6L4.2 8.9 6.7 5.9H5.1L5.9 4.2z" fill="#ffd23f" stroke="#2c2d33" stroke-width="0.25" />
      <circle class="smoke" cx="7" cy="0.4" r="1" fill="#e6e6e6" opacity="0.8" />
    </template>
    <template v-else-if="tile.kind === 'pump'">
      <rect x="2.2" y="1" width="5.6" height="4" rx="0.4" fill="#3aa0ff" stroke="#1b3e66" stroke-width="0.35" />
      <path d="M3 5l-0.8 4M7 5l0.8 4M3.5 7h3" stroke="#1b3e66" stroke-width="0.45" />
      <path d="M5 1.8c-0.9 1.1-1.2 1.6-1.2 2 0 0.7 0.5 1.1 1.2 1.1s1.2-0.4 1.2-1.1c0-0.4-0.3-0.9-1.2-2z" fill="#e9f6ff" />
    </template>
    <template v-else-if="tile.kind === 'school'">
      <rect x="0.8" y="3.6" width="8.4" height="5.4" fill="#f0c98a" stroke="#3a2a12" stroke-width="0.35" /><path d="M0.4 3.8L5 1l4.6 2.8z" fill="#c8302c" stroke="#3a2a12" stroke-width="0.3" />
      <rect x="4.2" y="6.4" width="1.6" height="2.6" fill="#6b431d" /><rect x="1.8" y="5" width="1.4" height="1.2" fill="#8fd3ff" /><rect x="6.8" y="5" width="1.4" height="1.2" fill="#8fd3ff" />
      <path d="M5 1V-0.4" stroke="#3a2a12" stroke-width="0.3" /><path d="M5 -0.4h1.6v0.9H5z" fill="#ffd23f" />
    </template>
    <!-- What it lacks, blinking. -->
    <g v-if="lack" class="lack" pointer-events="none">
      <rect x="6" y="0.4" width="3.6" height="3.6" fill="#14120c" opacity="0.75" />
      <path v-if="lack === 'power'" d="M8.1 0.9L6.8 2.6h1L7.3 3.6 8.9 1.9h-1l0.5-1z" fill="#ffd23f" />
      <path v-else-if="lack === 'water'" d="M7.8 0.9c-0.7 0.9-1 1.3-1 1.7 0 0.6 0.4 0.9 1 0.9s1-0.3 1-0.9c0-0.4-0.3-0.8-1-1.7z" fill="#3aa0ff" />
      <path v-else d="M6.6 3.2h2.4M7.8 1v2.2" stroke="#e8e2c4" stroke-width="0.5" />
    </g>
  </g>
</template>

<style scoped>
.lack { animation: lack-blink 1s steps(2) infinite; }
.smoke { animation: smoke-rise 2.4s ease-out infinite; transform-box: fill-box; }
.smoke.late { animation-delay: 1.2s; }
.grew { animation: grew-pop 600ms ease-out; transform-box: fill-box; transform-origin: center; }
@keyframes lack-blink { 50% { opacity: 0.2; } }
@keyframes smoke-rise { from { transform: translateY(0); opacity: 0.8; } to { transform: translateY(-3px) scale(1.6); opacity: 0; } }
@keyframes grew-pop { 40% { filter: brightness(1.5); } }
@media (prefers-reduced-motion: reduce) { .lack, .smoke, .grew { animation: none; } }
</style>
