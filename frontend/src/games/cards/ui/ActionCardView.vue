<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ActionCard } from '../engine/card-engine'

/** A Bomb Draw card: a big sign and its name on its own colour; its back when hidden. */
const props = defineProps<{ card: ActionCard; small?: boolean; mini?: boolean; selected?: boolean; dim?: boolean }>()
const { t } = useI18n()
const LOOKS: Record<string, [string, string]> = {
  bomb: ['💣', '#14120c'], defuse: ['🧯', '#1f9d55'], skip: ['⏭️', '#1e63d6'], attack: ['⚔️', '#e2262f'], peek: ['🔭', '#8a3ffc'],
  shuffle: ['🔀', '#0f8b8d'], favor: ['🤝', '#d9480f'], star: ['⭐', '#ffc21a'], moon: ['🌙', '#5c7cfa'], sun: ['☀️', '#f59f00'], cloud: ['☁️', '#74c0fc'],
}
const look = computed(() => (props.card.kind ? LOOKS[props.card.kind] : undefined))
</script>

<template>
  <span class="action-card" :class="{ small, mini, selected, dim }" :style="look ? { background: look[1] } : undefined" :data-action-card="card.kind ?? 'back'" :data-card-id="card.id >= 0 ? card.id : undefined">
    <template v-if="look">
      <span class="icon">{{ look[0] }}</span>
      <span class="name">{{ t(`games.cards.bombCards.${card.kind}`) }}</span>
    </template>
    <span v-else class="icon"><GameIcon name="burst" /></span>
  </span>
</template>

<style scoped>
.action-card {
  --w: clamp(2.6rem, min(12cqw, 15svh), 4.6rem);
  display: inline-grid;
  grid-template-rows: 1fr auto;
  place-items: center;
  width: var(--w);
  height: calc(var(--w) * 1.4);
  padding: 0.15rem;
  border: 2px solid #14120c;
  border-radius: 0.45rem;
  background: #2b2a26;
  box-shadow: inset 0 0 0 0.2rem #fffdf5;
  color: #fffdf5;
  flex-shrink: 0;
  transition: transform 0.15s;
}
.small { --w: clamp(1.7rem, min(7cqw, 9svh), 2.8rem); }
.mini { --w: 1.5rem; }
.mini .name { display: none; }
.icon { font-size: calc(var(--w) * 0.42); line-height: 1; }
.name { font-size: calc(var(--w) * 0.15); font-weight: 900; text-transform: uppercase; letter-spacing: 0.02em; background: #14120c; padding: 0 0.2rem; border-radius: 0.2rem; }
.small .name { display: none; }
.selected { transform: translateY(-0.6rem); box-shadow: inset 0 0 0 0.2rem #fffdf5, 0 0 0 3px var(--foreground); }
.dim { opacity: 0.4; }
</style>
