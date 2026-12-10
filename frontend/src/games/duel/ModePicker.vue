<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Level } from '../registry'
import type { Mode } from './duel'

/** Before a game of two: against the computer, at the level's strength, or two players on this device. */
defineProps<{ level: Level }>()
const emit = defineEmits<{ choose: [mode: Mode] }>()
const { t } = useI18n()
</script>

<template>
  <div class="mx-auto grid w-full max-w-sm gap-3 py-4" data-mode-picker>
    <strong class="text-base">{{ t('games.duel.howToPlay') }}</strong>
    <button type="button" class="grid gap-1 border-2 border-foreground/80 bg-card p-4 text-left shadow-[4px_4px_0_var(--hard-shadow)] hover:border-primary" data-mode="computer" @click="emit('choose', 'computer')">
      <span class="text-lg font-black">🤖 {{ t('games.duel.computer') }}</span>
      <span class="text-sm text-muted-foreground">{{ t('games.duel.computerHint', { level: t(`games.levels.${level}`) }) }}</span>
    </button>
    <button type="button" class="grid gap-1 border-2 border-foreground/80 bg-card p-4 text-left shadow-[4px_4px_0_var(--hard-shadow)] hover:border-primary" data-mode="local" @click="emit('choose', 'local')">
      <span class="text-lg font-black">👥 {{ t('games.duel.local') }}</span>
      <span class="text-sm text-muted-foreground">{{ t('games.duel.localHint') }}</span>
    </button>
    <slot />
  </div>
</template>
