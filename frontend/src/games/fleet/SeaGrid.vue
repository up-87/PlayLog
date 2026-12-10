<script setup lang="ts">
import { computed } from 'vue'
import { SIZE, shipCells, type Mark, type Ship } from './logic'

/** A sea: the ships where they may be seen, the marks of the shots at it; tappable where [active]. */
const props = defineProps<{ marks?: readonly Mark[]; fleet?: readonly (Ship | null)[]; active?: boolean; selected?: number; last?: number; label: string; preview?: { cells: number[]; ok: boolean } }>()
const emit = defineEmits<{ cell: [cell: number]; grab: [cell: number, event: PointerEvent] }>()

const ships = computed(() => {
  const at = new Map<number, number>()
  props.fleet?.forEach((ship, index) => ship && shipCells(ship).forEach((cell) => at.set(cell, index)))
  return at
})
</script>

<template>
  <div class="sea grid aspect-square w-full border-2 border-foreground/80 select-none" :class="{ 'sea-active': active }" role="grid" :aria-label="label">
    <button
      v-for="(_, cell) in SIZE * SIZE"
      :key="cell"
      type="button"
      class="sea-cell relative min-h-0 min-w-0"
      :class="{
        'sea-ship': ships.has(cell),
        'sea-selected': selected !== undefined && ships.get(cell) === selected,
        'sea-last': cell === last,
        'sea-preview': preview?.cells.includes(cell) && preview.ok,
        'sea-preview-bad': preview?.cells.includes(cell) && !preview.ok,
      }"
      :disabled="!active"
      :data-cell="cell"
      :data-mark="marks?.[cell] ?? 'unknown'"
      :data-ship="ships.has(cell) ? ships.get(cell) : undefined"
      @click="emit('cell', cell)"
      @pointerdown="ships.has(cell) && emit('grab', cell, $event)"
    >
      <span v-if="marks?.[cell] === 'miss'" class="sea-miss absolute inset-[38%] bg-foreground/45" />
      <span v-else-if="marks?.[cell] === 'hit'" class="sea-hit absolute inset-[12%] grid place-items-center bg-destructive text-[0.6rem] leading-none font-black text-white">✕</span>
      <span v-else-if="marks?.[cell] === 'sunk'" class="sea-sunk absolute inset-[6%] grid place-items-center border-2 border-black/60 bg-[#6b1d22] text-[0.6rem] leading-none font-black text-white/70">✕</span>
    </button>
  </div>
</template>

<style scoped>
.sea {
  grid-template-columns: repeat(10, 1fr);
  grid-template-rows: repeat(10, 1fr);
  background:
    linear-gradient(90deg, rgb(255 255 255 / 0.08) 1px, transparent 1px) 0 0 / 10% 100%,
    linear-gradient(rgb(255 255 255 / 0.08) 1px, transparent 1px) 0 0 / 100% 10%,
    #12324a;
  box-shadow: 4px 4px 0 var(--hard-shadow);
}
.sea-active .sea-cell:hover:not(:disabled) { background: color-mix(in srgb, var(--primary) 30%, transparent); }
.sea-active .sea-cell[data-mark='unknown'] { cursor: crosshair; }
.sea-ship::before { content: ''; position: absolute; inset: 8%; background: #8a97a8; border: 2px solid rgb(0 0 0 / 0.55); }
.sea-selected::before { background: var(--primary); }
.sea-preview::after { content: ''; position: absolute; inset: 8%; background: color-mix(in srgb, #1fbf4a 70%, transparent); border: 2px dashed #fff; }
.sea-preview-bad::after { content: ''; position: absolute; inset: 8%; background: color-mix(in srgb, #ef2d3b 60%, transparent); border: 2px dashed #fff; }
.sea-last { outline: 2px solid var(--foreground); outline-offset: -2px; }
.sea-hit, .sea-miss, .sea-sunk { animation: sea-splash 260ms ease-out; }
@keyframes sea-splash { from { transform: scale(1.8); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .sea-hit, .sea-miss, .sea-sunk { animation: none; }
}
</style>
