<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/** One small button that orders the hand: each tap the next order (by colour, by number, by suit, by rank). */
const props = defineProps<{ modes: string[]; mode: string }>()
const emit = defineEmits<{ choose: [mode: string] }>()
const { t } = useI18n()
const next = computed(() => props.modes[(props.modes.indexOf(props.mode) + 1) % props.modes.length]!)
</script>

<template>
  <button
    type="button"
    class="h-6 shrink-0 border-2 border-foreground/40 bg-card px-1.5 text-[0.65rem] font-black uppercase hover:border-foreground"
    :aria-label="`${t('games.cards.sort.title')}: ${t(`games.cards.sort.${mode}`)}`"
    v-tooltip="t('games.cards.sort.title')"
    data-hand-sort
    :data-sort="mode"
    @click="emit('choose', next)"
  >⇅ {{ t(`games.cards.sort.${mode}`) }}</button>
</template>
