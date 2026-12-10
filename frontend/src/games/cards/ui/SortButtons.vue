<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** Two or more small buttons that order the hand: by colour, by number, by suit, by rank. */
defineProps<{ modes: string[]; mode: string }>()
const emit = defineEmits<{ choose: [mode: string] }>()
const { t } = useI18n()
</script>

<template>
  <div class="flex items-center gap-1 text-xs font-bold" role="group" :aria-label="t('games.cards.sort.title')" data-hand-sort>
    <span class="text-muted-foreground" aria-hidden="true">⇅</span>
    <button
      v-for="each in modes"
      :key="each"
      type="button"
      class="h-7 border-2 px-2"
      :class="each === mode ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/30 bg-card hover:border-foreground'"
      :aria-pressed="each === mode"
      :data-sort="each"
      @click="emit('choose', each)"
    >{{ t(`games.cards.sort.${each}`) }}</button>
  </div>
</template>
