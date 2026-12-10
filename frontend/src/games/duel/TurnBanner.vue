<script setup lang="ts">
import { PLAYER_COLORS, type Player } from './duel'

/** Whose move it is, in that player's colour (or [colors], background and text, by player); without a player (e.g. at the end) in plain colours. */
defineProps<{ player?: Player; text: string; colors?: readonly [readonly [string, string], readonly [string, string]] }>()
</script>

<template>
  <p
    class="duel-banner m-0 flex items-center gap-2 border-2 border-foreground/80 px-3 py-2 font-black transition-colors"
    :style="player === undefined ? undefined : colors ? { background: colors[player][0], color: colors[player][1] } : { background: PLAYER_COLORS[player], color: '#14120c' }"
    role="status"
    aria-live="polite"
    :data-turn="player"
  >
    <span v-if="player !== undefined" class="size-3 shrink-0 border-2 border-black/70 bg-white/60" />
    {{ text }}
  </p>
</template>
