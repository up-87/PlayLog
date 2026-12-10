<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/** How many cards a player holds, as that many little card backs side by side; past [max], a number besides. */
const props = withDefaults(defineProps<{ count: number; max?: number; kind?: 'color' | 'plain' }>(), { max: 10, kind: 'plain' })
const { t } = useI18n()
const shown = computed(() => Math.min(props.count, props.max))
</script>

<template>
  <span class="flex items-center" role="img" :aria-label="t('games.cards.colorMatch.cards', { count })" :data-backs="count">
    <span v-for="n in shown" :key="n" class="back" :class="kind" aria-hidden="true" />
    <span v-if="count > max || count === 0" class="ml-1 text-[0.65rem] font-black tabular-nums" aria-hidden="true">{{ count > max ? `+${count - max}` : '0' }}</span>
  </span>
</template>

<style scoped>
.back {
  width: 0.6rem;
  height: 0.85rem;
  border: 1px solid #14120c;
  border-radius: 2px;
  background: repeating-linear-gradient(45deg, #2a3a8c 0 2px, #3d52b8 2px 4px);
  box-shadow: 1px 1px 0 rgb(0 0 0 / 0.35);
}
.back.color { background: radial-gradient(ellipse at center, #e2262f 0 35%, #14120c 40%); }
/* A big hand overlaps more, so ten stay narrow. */
.back + .back { margin-left: -0.25rem; }
</style>
