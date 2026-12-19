<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** A small switch in the pile's corner: the last plays stacked, or only the top one. */
defineProps<{ stacked: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    class="absolute top-1 right-1 z-20 h-6 border-2 px-1.5 text-[0.65rem] font-black uppercase"
    :class="stacked ? 'border-white bg-white/90 text-[#14120c]' : 'border-white/50 bg-transparent text-white/80 hover:border-white'"
    :aria-pressed="stacked"
    :title="t('games.cards.stackHint')"
    data-stack-toggle
    @click="emit('toggle')"
  >▤ {{ t('games.cards.stack') }}</button>
</template>
