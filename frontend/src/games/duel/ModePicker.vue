<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Level } from '../registry'
import { rememberedMode, rememberMode, type Mode } from './duel'

/** Before a game of two: against the computer, at the level's strength, two players on this device, or (where [online]) a friend elsewhere by correspondence. Two phones meet in the lobby on the home page. */
const props = withDefaults(defineProps<{ level: Level; game: string; online?: boolean }>(), { online: true })
const emit = defineEmits<{ choose: [mode: Mode] }>()
const { t } = useI18n()
/** How to play this match, remembered for the next. */
function choose(mode: Mode) {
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
      <span class="text-lg font-black"><GameIcon name="bot" /> {{ t('games.duel.computer') }}</span>
      <span class="text-sm text-muted-foreground">{{ t('games.duel.computerHint', { level: t(`games.levels.${level}`) }) }}</span>
    </button>
    <button type="button" class="grid gap-1 border-2 border-foreground/80 bg-card p-4 text-left shadow-[4px_4px_0_var(--hard-shadow)] hover:border-primary" data-mode="local" @click="choose('local')">
      <span class="text-lg font-black"><GameIcon name="people" /> {{ t('games.duel.local') }}</span>
      <span class="text-sm text-muted-foreground">{{ t('games.duel.localHint') }}</span>
    </button>
    <!-- A friend elsewhere: the game kept on the server, each moving when they like. -->
    <RouterLink v-if="online" :to="`/match?game=${game}`" class="grid gap-1 border-2 border-foreground/80 bg-card p-4 text-left text-foreground no-underline shadow-[4px_4px_0_var(--hard-shadow)] hover:border-primary" data-mode="online">
      <span class="text-lg font-black"><GameIcon name="globe" /> {{ t('games.duel.online') }}</span>
      <span class="text-sm text-muted-foreground">{{ t('games.duel.onlineHint') }}</span>
    </RouterLink>
    <slot />
  </div>
</template>
