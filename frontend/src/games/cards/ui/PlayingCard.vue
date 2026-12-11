<script setup lang="ts">
import { computed } from 'vue'
import { rankLabel, SUIT_SIGNS, type Card } from '../engine/card-engine'

/** A playing card that turns over in 3D when it is revealed; [small] for opponents' cards and piles. */
const props = defineProps<{ card: Card; small?: boolean; mini?: boolean; selected?: boolean; playable?: boolean; dim?: boolean }>()
const red = computed(() => props.card.suit === 'H' || props.card.suit === 'D')
const shown = computed(() => props.card.rank !== null && props.card.suit !== null)
</script>

<template>
  <span
    class="playing-card"
    :class="{ small, mini, selected, playable, dim, shown }"
    :data-card="shown ? `${rankLabel(card.rank)}${card.suit}` : 'back'"
    :data-card-id="card.id >= 0 ? card.id : undefined"
  >
    <span class="inner">
      <span class="face front" :class="red ? 'text-[#d7263d]' : 'text-[#14120c]'">
        <template v-if="shown">
          <span class="corner">{{ rankLabel(card.rank) }}<br />{{ SUIT_SIGNS[card.suit!] }}</span>
          <span class="pip">{{ SUIT_SIGNS[card.suit!] }}</span>
        </template>
      </span>
      <span class="face back" aria-hidden="true" />
    </span>
  </span>
</template>

<style scoped>
.playing-card {
  --w: clamp(2.4rem, min(11cqw, 9.5svh), 4.4rem);
  display: inline-block;
  width: var(--w);
  height: calc(var(--w) * 1.4);
  perspective: 600px;
  flex-shrink: 0;
  transition: transform 0.15s;
}
.playing-card.small { --w: clamp(1.5rem, min(7cqw, 6svh), 2.8rem); }
.playing-card.mini { --w: 1.5rem; }
.inner {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 0.45s cubic-bezier(0.3, 0.7, 0.4, 1.2);
  transform: rotateY(180deg);
}
.shown .inner { transform: rotateY(0deg); }
.face {
  position: absolute;
  inset: 0;
  border: 2px solid #14120c;
  border-radius: 0.35rem;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  overflow: hidden;
}
.front { background: #fffdf5; display: grid; place-items: center; font-weight: 900; }
.back {
  transform: rotateY(180deg);
  background: repeating-linear-gradient(45deg, #ffd23f 0 6px, #f4b400 6px 12px);
  box-shadow: inset 0 0 0 3px #fffdf5;
}
.corner { position: absolute; top: 0.1rem; left: 0.2rem; font-size: calc(var(--w) * 0.27); line-height: 0.95; text-align: center; }
.pip { font-size: calc(var(--w) * 0.55); line-height: 1; }
.small .corner { font-size: calc(var(--w) * 0.34); }
.small .pip { font-size: calc(var(--w) * 0.45); margin-top: 0.6em; }
.selected { transform: translateY(-0.6rem); }
.selected .front { box-shadow: 0 0 0 3px var(--primary); }
.playable .front { box-shadow: 0 0 0 2px var(--primary); }
.dim { opacity: 0.45; }
@media (prefers-reduced-motion: reduce) {
  .inner, .playing-card { transition: none; }
}
</style>
