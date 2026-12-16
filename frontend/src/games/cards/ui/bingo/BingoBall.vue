<script setup lang="ts">
import { computed } from 'vue'
import { BALL_HEX, ballColor } from '../../games/bingo-cards'

/** A bingo ball: its block's colour, the number on a white spot; [plop] drops it in with a bounce. */
const props = withDefaults(defineProps<{ n: number; size?: string; plop?: boolean }>(), { size: '2.5rem', plop: false })
const color = computed(() => BALL_HEX[ballColor(props.n)])
</script>

<template>
  <span
    class="bingo-ball relative inline-grid shrink-0 place-items-center rounded-full font-black tabular-nums select-none"
    :class="plop ? 'plop' : ''"
    :style="{ width: size, height: size, fontSize: `calc(${size} * 0.36)`, background: `radial-gradient(circle at 32% 28%, #fff8 0 12%, transparent 13%), ${color}` }"
    :data-ball="n"
    :aria-label="String(n)"
  >
    <span class="grid size-[62%] place-items-center rounded-full bg-white text-black shadow-[inset_0_-2px_0_#0002]">{{ n }}</span>
  </span>
</template>

<style scoped>
.bingo-ball { box-shadow: inset -3px -4px 0 #0003, 2px 2px 0 var(--hard-shadow); }
.plop { animation: plop 0.7s cubic-bezier(0.3, 0.7, 0.4, 1) both; }
@keyframes plop {
  0% { transform: translateY(-140%) scale(0.6); opacity: 0; }
  45% { transform: translateY(0) scale(1.08, 0.9); opacity: 1; }
  65% { transform: translateY(-18%) scale(0.96, 1.04); }
  82% { transform: translateY(0) scale(1.03, 0.97); }
  100% { transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .plop { animation: none; }
}
</style>
