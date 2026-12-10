<script setup lang="ts">
import { inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { SHOW_LEVELS } from '../registry'
import { rememberMode, type Mode } from './duel'

/** How this game of two is played, and a way to choose again: the matches after keep the mode. */
const props = defineProps<{ mode: Mode; game: string }>()
const emit = defineEmits<{ change: [] }>()
const { t } = useI18n()
const showLevels = inject(SHOW_LEVELS, undefined)

function change() {
  rememberMode(props.game, undefined)
  showLevels?.(true)
  emit('change')
}
</script>

<template>
  <p class="mx-auto m-0 flex items-center gap-2 text-xs text-muted-foreground" data-mode-switch>
    {{ mode === 'computer' ? `🤖 ${t('games.duel.computer')}` : `👥 ${t('games.duel.local')}` }}
    <button type="button" class="font-bold text-foreground underline hover:text-primary" data-mode-change @click="change">{{ t('games.duel.changeMode') }}</button>
  </p>
</template>
