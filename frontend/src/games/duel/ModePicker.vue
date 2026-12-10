<script setup lang="ts">
import { inject, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { SHOW_LEVELS, type Level } from '../registry'
import { openTable } from '../table-door'
import { rememberedMode, rememberMode, type Mode } from './duel'

/** Before a game of two: against the computer, at the level's strength, two players on this device, or on two phones at the table. */
const props = defineProps<{ level: Level; game: string }>()
const emit = defineEmits<{ choose: [mode: Mode] }>()
const { t } = useI18n()
const showLevels = inject(SHOW_LEVELS, undefined)

/** Two on one device play without levels: the page hides them until the next game. */
function choose(mode: Mode) {
  showLevels?.(mode === 'computer')
  rememberMode(props.game, mode)
  emit('choose', mode)
}

// The next match plays as the last did; the switch in the game asks again (ModeSwitch).
onMounted(() => {
  const remembered = rememberedMode(props.game)
  if (remembered) choose(remembered)
})
</script>

<template>
  <div class="mx-auto grid w-full max-w-sm gap-3 py-4" data-mode-picker>
    <strong class="text-base">{{ t('games.duel.howToPlay') }}</strong>
    <button type="button" class="grid gap-1 border-2 border-foreground/80 bg-card p-4 text-left shadow-[4px_4px_0_var(--hard-shadow)] hover:border-primary" data-mode="computer" @click="choose('computer')">
      <span class="text-lg font-black">🤖 {{ t('games.duel.computer') }}</span>
      <span class="text-sm text-muted-foreground">{{ t('games.duel.computerHint', { level: t(`games.levels.${level}`) }) }}</span>
    </button>
    <button type="button" class="grid gap-1 border-2 border-foreground/80 bg-card p-4 text-left shadow-[4px_4px_0_var(--hard-shadow)] hover:border-primary" data-mode="local" @click="choose('local')">
      <span class="text-lg font-black">👥 {{ t('games.duel.local') }}</span>
      <span class="text-sm text-muted-foreground">{{ t('games.duel.localHint') }}</span>
    </button>
    <button type="button" class="grid gap-1 border-2 border-foreground/80 bg-card p-4 text-left shadow-[4px_4px_0_var(--hard-shadow)] hover:border-primary" data-mode="phones" @click="openTable(game)">
      <span class="text-lg font-black">📱 {{ t('games.duel.phones') }}</span>
      <span class="text-sm text-muted-foreground">{{ t('games.duel.phonesHint') }}</span>
    </button>
    <slot />
  </div>
</template>
