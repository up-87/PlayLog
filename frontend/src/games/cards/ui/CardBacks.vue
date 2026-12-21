<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionCardView from './ActionCardView.vue'
import ColorCardView from './ColorCardView.vue'
import PlayingCard from './PlayingCard.vue'

/**
 * How many cards a player holds, as that many backs of the game's own deck, fanned across the
 * seat's box: few lie side by side, many overlap more; past [max], a number besides.
 */
const props = withDefaults(defineProps<{ count: number; max?: number; kind?: 'color' | 'plain' | 'action'; width?: number }>(), { max: 12, kind: 'plain', width: 6 })
const { t } = useI18n()
const shown = computed(() => Math.min(props.count, props.max))
/**
 * The room the fan takes, the same for any count so the seats keep their size (less the number
 * beside, past [max]), and the step from one card to the next, at most the card's width: 1.5rem.
 */
const CARD = 1.5
const room = computed(() => (props.count > props.max ? props.width - 1.6 : props.width))
const step = computed(() => (shown.value > 1 ? Math.min(CARD * 0.62, (room.value - CARD) / (shown.value - 1)) : CARD))
</script>

<template>
  <span class="backs flex h-[2.55rem] items-center justify-center pt-0.5" role="img" v-tooltip="t('games.cards.colorMatch.cards', { count })" :aria-label="t('games.cards.colorMatch.cards', { count })" :data-backs="count" :style="{ '--overlap': `${step - CARD}rem`, width: `${width}rem` }">
    <template v-for="n in shown" :key="n">
      <ColorCardView v-if="kind === 'color'" class="seat-back" :card="{ id: -1, color: null, symbol: null, faceUp: false }" mini aria-hidden="true" />
      <ActionCardView v-else-if="kind === 'action'" class="seat-back" :card="{ id: -1, kind: null, faceUp: false }" mini aria-hidden="true" />
      <PlayingCard v-else class="seat-back" :card="{ id: -1, suit: null, rank: null, faceUp: false }" mini aria-hidden="true" />
    </template>
    <span v-if="count > max || count === 0" class="ml-1 text-[0.7rem] font-black tabular-nums" aria-hidden="true">{{ count > max ? `+${count - max}` : '0' }}</span>
  </span>
</template>

<style scoped>
.backs :deep(.seat-back + .seat-back) { margin-left: var(--overlap); }
/* Each back keeps its own frame; a dark line on its left parts it from the one below. */
.backs :deep(.seat-back + .seat-back) { filter: drop-shadow(-1px 0 0 rgb(0 0 0 / 0.6)); }
</style>
