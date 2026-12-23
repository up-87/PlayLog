<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * The shoe on the felt: how many decks it holds, a bar of the cards still in it with the red cut
 * card at its depth, and once the cut card is out, a sign that this is the last hand before the shuffle.
 */
const props = defineProps<{ decks: number; left: number; cutAt: number; cutOut: boolean }>()
const { t } = useI18n()
const size = computed(() => props.decks * 52)
const percent = (cards: number) => `${Math.min(100, Math.max(0, (cards / size.value) * 100))}%`
</script>

<template>
  <div class="flex items-center gap-1.5" data-shoe :aria-label="t('games.cards.blackjack.shoe', { count: left })">
    <span class="flex items-center" data-shoe-decks>
      <span v-for="deck in Math.min(decks, 8)" :key="deck" class="-ml-1.5 h-3.5 w-2.5 rounded-[2px] border border-white bg-[#b3242f] first:ml-0" />
      <span class="ml-1">{{ t('games.cards.blackjack.decks', { n: decks }, decks) }}</span>
    </span>
    <span class="relative h-2.5 w-20 border border-white/80 bg-black/35 sm:w-28" aria-hidden="true">
      <span class="absolute inset-y-0 left-0 bg-white/85 transition-[width] duration-300" :style="{ width: percent(left) }" />
      <span class="absolute -inset-y-1 w-1 -translate-x-1/2 bg-[#ff4757] shadow-[0_0_0_1px_#14120c]" :style="{ left: percent(cutAt) }" data-cut-card />
    </span>
    <span class="font-mono">{{ left }}</span>
    <span v-if="cutOut" class="animate-pulse bg-[#ff4757] px-1 text-white" data-cut-out>✂ {{ t('games.cards.blackjack.lastHand') }}</span>
  </div>
</template>
