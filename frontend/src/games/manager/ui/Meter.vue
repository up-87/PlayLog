<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
/** A mood from 0 to 100 as a bar: red, yellow, green. */
const props = defineProps<{ icon: string; label: string; value: number }>()
const color = () => (props.value >= 60 ? '#16a34a' : props.value >= 30 ? '#eab308' : '#dc2626')
</script>

<template>
  <div class="border-2 border-foreground bg-card px-2 py-1 shadow-[2px_2px_0_var(--hard-shadow)]">
    <div class="flex items-center justify-between text-xs font-black uppercase">
      <span>{{ icon }} {{ label }}</span>
      <span class="tabular-nums">{{ Math.round(value) }}</span>
    </div>
    <div class="mt-1 h-2.5 border border-foreground/70 bg-muted" role="meter" v-tooltip="label" :aria-label="label" :aria-valuenow="Math.round(value)" aria-valuemin="0" aria-valuemax="100">
      <div class="h-full transition-[width] duration-500" :style="{ width: `${value}%`, background: color() }" />
    </div>
  </div>
</template>
