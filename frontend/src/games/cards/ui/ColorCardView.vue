<script setup lang="ts">
import { computed } from 'vue'
import type { ColorCard } from '../engine/card-engine'

/**
 * A bold Color Match card: a big number or sign on its colour, the sign again in two corners; a +2
 * shows two little cards, a +4 four in every colour; a dark wild one; a silver mirror card, and on
 * the pile the card it copied with a mirror's shine; its back when hidden.
 */
const props = defineProps<{ card: ColorCard; small?: boolean; mini?: boolean; selected?: boolean; playable?: boolean; dim?: boolean; label?: string }>()
const SIGNS: Record<string, string> = { skip: '⊘', reverse: '⇄', draw2: '+2', wild: '★', wild4: '+4', mirror: '🪞' }
/** The card as it shows: a mirror card on the pile as the card it copied. */
const face = computed(() => (props.card.as ? { ...props.card, ...props.card.as } : props.card))
const sign = computed(() => (face.value.symbol ? SIGNS[face.value.symbol] ?? face.value.symbol : ''))
const shown = computed(() => props.card.symbol !== null)
/** The little cards a draw card shows, in their colours. */
const drawn = computed(() => (face.value.symbol === 'draw2' ? [face.value.color, face.value.color] : face.value.symbol === 'wild4' ? ['blue', 'green', 'yellow', 'red'] : []))
</script>

<template>
  <span class="color-card" :class="[{ small, mini, selected, playable, dim, shown, mirrored: !!card.as }, shown ? (face.symbol === 'mirror' ? 'c-mirror' : `c-${face.color}`) : 'c-back']" :data-color-card="shown ? `${face.color}:${face.symbol}` : 'back'" :data-card-id="card.id >= 0 ? card.id : undefined" :aria-label="label">
    <template v-if="shown">
      <span class="index top" aria-hidden="true">{{ sign }}</span>
      <span class="oval">
        <span v-if="drawn.length" class="minis" :class="`n${drawn.length}`" aria-hidden="true">
          <span v-for="(color, index) in drawn" :key="index" class="minicard" :class="`m-${color}`" :style="{ '--i': index }" />
        </span>
        <span v-else class="sign">{{ sign }}</span>
      </span>
      <span class="index bottom" aria-hidden="true">{{ sign }}</span>
      <span v-if="card.as" class="mirror-mark" aria-hidden="true">🪞</span>
    </template>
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
.mini { --w: 1.5rem; border-width: 1px; border-radius: 0.2rem; box-shadow: inset 0 0 0 0.1rem #fffdf5; }
.mini .logo { font-size: 0.4rem; }
/* The sign small in two corners, as on a real deck; too small to read on the smallest cards. */
.index { position: absolute; font-size: calc(var(--w) * 0.2); line-height: 1; color: #fffdf5; text-shadow: 0 1px 0 #14120c; }
.index.top { top: 0.32rem; left: 0.34rem; }
.index.bottom { right: 0.34rem; bottom: 0.32rem; transform: rotate(180deg); }
.small .index, .mini .index { display: none; }
/* A draw card: little cards on each other in the oval, a +4 fanned in all four colours. */
.minis { position: relative; width: 74%; height: 80%; transform: rotate(20deg); }
.minicard {
  position: absolute;
  width: 52%;
  height: 68%;
  border: 1.5px solid #14120c;
  border-radius: 0.15rem;
  box-shadow: inset 0 0 0 1.5px #fffdf5;
}
.n2 .minicard { left: calc(10% + var(--i) * 32%); top: calc(26% - var(--i) * 20%); }
.n4 .minicard { width: 44%; height: 58%; left: calc(var(--i) * 18.5%); top: calc(40% - var(--i) * 13%); }
.m-red { background: #e2262f; }
.m-yellow { background: #ffc21a; }
.m-green { background: #1f9d55; }
.m-blue { background: #1e63d6; }
.c-red { background: #e2262f; }
.c-yellow { background: #ffc21a; }
.c-green { background: #1f9d55; }
.c-blue { background: #1e63d6; }
.c-wild { background: conic-gradient(#e2262f 0 25%, #ffc21a 0 50%, #1f9d55 0 75%, #1e63d6 0); }
.c-back { background: #14120c; color: #ffd23f; }
/* A mirror card: polished silver; on the pile, the copied card with a glint across and a little mirror. */
.c-mirror { background: linear-gradient(135deg, #f4f8fb 0%, #a9b6c0 38%, #fdfeff 50%, #8d9aa5 64%, #dfe6ec 100%); }
.c-mirror .index { color: #14120c; text-shadow: none; }
.mirrored { overflow: hidden; }
.mirrored::after { content: ''; position: absolute; inset: 0; background: linear-gradient(120deg, transparent 30%, rgb(255 255 255 / 0.55) 42%, transparent 52%); pointer-events: none; }
.mirror-mark { position: absolute; top: 0.2rem; right: 0.25rem; font-size: calc(var(--w) * 0.2); line-height: 1; }
.small .mirror-mark, .mini .mirror-mark { display: none; }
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
