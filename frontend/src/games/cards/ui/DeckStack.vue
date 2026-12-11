<script setup lang="ts">
import { computed, ref, watch } from 'vue'

/**
 * A pile to draw from, as high as the cards in it: a full one stands tall in layers, a low one
 * is a thin stack, an empty one an outline. The top card is the slot; the layers are its edges.
 */
const props = defineProps<{ count: number }>()
/** The most this pile held, so that its height shows how much is left of it. */
const most = ref(Math.max(1, props.count))
watch(() => props.count, count => { if (count > most.value) most.value = count })
const LAYERS = 8
const layers = computed(() => (props.count <= 0 ? 0 : Math.max(1, Math.ceil((props.count / most.value) * LAYERS))))
</script>

<template>
  <span class="deck relative inline-grid" data-deck :class="{ empty: count <= 0 }" :style="{ '--layers': layers }" :data-deck-layers="layers">
    <span v-for="n in Math.max(0, layers - 1)" :key="n" class="edge" :style="{ '--n': layers - n }" aria-hidden="true" />
    <span class="top"><slot /></span>
  </span>
</template>

<style scoped>
/* Each layer a card's edge a little down and right of the one above; the top card lifted by them all. */
.deck { padding: 0 calc(var(--layers) * 1px) calc(var(--layers) * 3px) 0; }
.edge, .top { grid-area: 1 / 1; }
.edge {
  transform: translate(calc(var(--n) * 1px), calc(var(--n) * 3px));
  border: 1px solid #14120c;
  border-radius: 0.45rem;
  background: #fffdf5;
}
/* Light and shaded edges by turns, so every card of the stack shows. */
.edge:nth-child(even) { background: #c9c3b0; }
.top { position: relative; z-index: 1; transition: transform 0.2s; }
.empty .top { opacity: 0.25; filter: grayscale(1); }
</style>
