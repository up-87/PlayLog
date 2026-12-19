<script setup lang="ts">
import { computed } from 'vue'
import PlayingCard from './PlayingCard.vue'
import type { Card } from '../engine/card-engine'

/**
 * A pile of plays as in Color Match: the last few lie on each other, the older shifted left and a
 * little turned, the newest straight on top; unstacked, only the newest. [faded]: a pile just
 * cleared, still in sight.
 */
const props = defineProps<{ plays: Card[][]; stacked: boolean; faded?: boolean }>()
const shown = computed(() => (props.stacked ? props.plays.slice(-4) : props.plays.slice(-1)))
const TILT = [-12, 8, -5, 0]
</script>

<template>
  <TransitionGroup tag="div" name="pile" class="pile relative" :class="{ faded }" data-pile-stack>
    <span
      v-for="(cards, index) in shown"
      :key="cards.map(card => card.id).join('-')"
      class="pile-play flex gap-1"
      :class="index < shown.length - 1 && 'pointer-events-none'"
      :style="{ '--tilt': `${TILT[TILT.length - shown.length + index]}deg`, '--shift': `${(index - shown.length + 1) * 0.7}rem`, zIndex: index }"
      :aria-hidden="index < shown.length - 1 || undefined"
      :data-pile-play="index === shown.length - 1 ? 'top' : 'under'"
    >
      <PlayingCard v-for="card in cards" :key="card.id" :card="card" />
    </span>
  </TransitionGroup>
</template>

<style scoped>
/* Every play in the same place, the older ones shifted left and turned. */
.pile { display: grid; justify-items: center; padding-left: 2.1rem; }
.pile-play { grid-area: 1 / 1; transform: translateX(var(--shift)) rotate(var(--tilt)); transition: transform 0.25s ease, opacity 0.4s; }
.faded .pile-play { opacity: 0.55; filter: saturate(0.6); }
.pile-enter-active { transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.3, 1.2), opacity 0.2s; }
.pile-enter-from { opacity: 0; transform: translateY(-1.5rem) scale(1.15) rotate(var(--tilt)); }
.pile-leave-active { transition: opacity 0.2s; }
.pile-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .pile-play, .pile-enter-active, .pile-leave-active { transition: none; } }
</style>
