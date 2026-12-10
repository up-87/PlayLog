<script setup lang="ts">
import { computed } from 'vue'
import type { ColorCard } from '../engine/card-engine'

/** A bold Color Match card: a big number or sign on its colour; a dark wild one; its back when hidden. */
const props = defineProps<{ card: ColorCard; small?: boolean; selected?: boolean; playable?: boolean; dim?: boolean; label?: string }>()
const SIGNS: Record<string, string> = { skip: '⊘', reverse: '⇄', draw2: '+2', wild: '★', wild4: '+4' }
const sign = computed(() => (props.card.symbol ? SIGNS[props.card.symbol] ?? props.card.symbol : ''))
const shown = computed(() => props.card.symbol !== null)
</script>

<template>
  <span class="color-card" :class="[{ small, selected, playable, dim, shown }, shown ? `c-${card.color}` : 'c-back']" :data-color-card="shown ? `${card.color}:${card.symbol}` : 'back'" :aria-label="label">
    <span v-if="shown" class="oval"><span class="sign">{{ sign }}</span></span>
    <span v-else class="logo">PL</span>
  </span>
</template>

<style scoped>
.color-card {
  --w: clamp(2.5rem, min(11.5cqw, 9.5svh), 4.5rem);
  position: relative;
  display: inline-grid;
  place-items: center;
  width: var(--w);
  height: calc(var(--w) * 1.45);
  border: 2px solid #14120c;
  border-radius: 0.45rem;
  box-shadow: inset 0 0 0 0.22rem #fffdf5;
  flex-shrink: 0;
  font-weight: 900;
  transition: transform 0.15s;
}
.small { --w: clamp(1.6rem, min(6.5cqw, 9svh), 2.6rem); }
.c-red { background: #e2262f; }
.c-yellow { background: #ffc21a; }
.c-green { background: #1f9d55; }
.c-blue { background: #1e63d6; }
.c-wild { background: conic-gradient(#e2262f 0 25%, #ffc21a 0 50%, #1f9d55 0 75%, #1e63d6 0); }
.c-back { background: #14120c; color: #ffd23f; }
.oval {
  display: grid;
  place-items: center;
  width: 78%;
  height: 70%;
  border-radius: 50%;
  background: #fffdf5;
  transform: rotate(-20deg);
}
.c-wild .oval { background: #14120c; color: #fffdf5; }
.sign { transform: rotate(20deg); font-size: calc(var(--w) * 0.42); line-height: 1; color: #14120c; }
.c-wild .sign { color: #fffdf5; }
.c-red .sign { color: #e2262f; }
.c-yellow .sign { color: #b07c00; }
.c-green .sign { color: #1f9d55; }
.c-blue .sign { color: #1e63d6; }
.logo { font-size: calc(var(--w) * 0.3); transform: rotate(-20deg); }
.selected { transform: translateY(-0.6rem); box-shadow: inset 0 0 0 0.22rem #fffdf5, 0 0 0 3px var(--foreground); }
.playable { transform: translateY(-0.25rem); }
.dim { filter: saturate(0.25) brightness(0.8); }
</style>
